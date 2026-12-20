declare module "sql.js" {
  type Cell = string | number | null;
  export interface Database {
    run(sql: string, params?: Cell[]): Database;
    prepare(sql: string): { run(params: Cell[]): void; free(): boolean };
    exec(
      sql: string,
      params?: Cell[],
    ): { columns: string[]; values: Cell[][] }[];
    close(): void;
  }
  export default function initSqlJs(config?: {
    locateFile?: (name: string) => string;
  }): Promise<{ Database: new () => Database }>;
}
