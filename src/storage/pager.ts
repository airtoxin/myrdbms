import { open, stat } from "fs/promises";
import { FileHandle } from "node:fs/promises";

export type PageId = number;

export interface Pager {
  readonly pageSize: number;

  /**
   * 指定ページを読み込む。
   * 存在しないページを読もうとした場合は例外。
   */
  readPage(pageId: PageId): Promise<Buffer>;

  /**
   * 指定ページを書き込む。
   * bufのサイズはpageSizeと一致していなければならない。
   */
  writePage(pageId: PageId, buf: Buffer): Promise<void>;

  /**
   * 新しい空ページをファイル末尾に追加し、
   * その pageId を返す。
   */
  allocatePage(): Promise<PageId>;

  /**
   * 現在存在するページ数を返す。
   */
  getPageCount(): Promise<number>;

  /**
   * ファイルを閉じる。
   */
  close(): Promise<void>;
}

class FilePager implements Pager {
  public readonly pageSize: number;
  constructor(
    private readonly filePath: string,
    pageSize: number,
    private readonly fh: FileHandle,
  ) {
    if (!Number.isInteger(pageSize) || pageSize <= 0) {
      throw new Error(`pageSize must be positive integer: ${pageSize}`);
    }
    this.pageSize = pageSize;
  }

  static async openFile(filePath: string, pageSize = 4096): Promise<FilePager> {
    const fh = await open(filePath, "a+"); // read/write, create if not exists
    const pager = new FilePager(filePath, pageSize, fh);
    await pager.assertFileAligned();
    return pager;
  }

  private assertValidPageId(pageId: PageId): void {
    if (!Number.isInteger(pageId) || pageId < 0) {
      throw new Error(`invalid pageId: ${pageId}`);
    }
  }

  private async assertFileAligned(): Promise<void> {
    await this.getPageCount();
  }

  async readPage(pageId: PageId): Promise<Buffer> {
    this.assertValidPageId(pageId);
    const pageCount = await this.getPageCount();
    if (pageId >= pageCount) {
      throw new Error(
        `readPage out of range: pageId=${pageId}, pageCount=${pageCount}`,
      );
    }

    const buf = Buffer.allocUnsafe(this.pageSize);
    const position = this.pageSize * pageId;
    await this.fh.read(buf, 0, this.pageSize, position);
    return buf;
  }

  async writePage(pageId: PageId, buf: Buffer): Promise<void> {
    this.assertValidPageId(pageId);
    if (buf.length !== this.pageSize) {
      throw new Error(
        `writePage buffer length mismatch: expected=${this.pageSize}, got=${buf.length}`,
      );
    }

    const pageCount = await this.getPageCount();
    if (pageId >= pageCount) {
      throw new Error(
        `writePage out of range: pageId=${pageId}, pageCount=${pageCount}`,
      );
    }

    const position = this.pageSize * pageId;
    const { bytesWritten } = await this.fh.write(buf, 0, buf.length, position);
    if (bytesWritten !== this.pageSize) {
      throw new Error(
        `short write: expected=${this.pageSize}, got=${bytesWritten}`,
      );
    }
  }

  async allocatePage(): Promise<PageId> {
    const pageId = await this.getPageCount();
    const zero = Buffer.alloc(this.pageSize, 0);

    // 末尾に追記（position=nullでappend）
    const { bytesWritten } = await this.fh.write(zero, 0, zero.length, null);
    if (bytesWritten !== this.pageSize) {
      throw new Error(
        `short append: expected=${this.pageSize}, got=${bytesWritten}`,
      );
    }

    await this.fh.sync();

    return pageId;
  }

  async getPageCount(): Promise<number> {
    const st = await stat(this.filePath);
    if (st.size % this.pageSize !== 0) {
      throw new Error(
        `file size not aligned: size=${st.size}, pageSize=${this.pageSize}`,
      );
    }
    return Math.floor(st.size / this.pageSize);
  }

  async close(): Promise<void> {
    await this.fh.close();
  }
}
