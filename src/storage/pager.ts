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
