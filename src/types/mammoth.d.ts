declare module "mammoth" {
  export interface ConversionMessage {
    type: "warning" | "error";
    message: string;
  }

  export interface ConversionResult {
    value: string;
    messages: ConversionMessage[];
  }

  export function convertToMarkdown(input: { arrayBuffer: ArrayBuffer }): Promise<ConversionResult>;
  export function extractRawText(input: { arrayBuffer: ArrayBuffer }): Promise<ConversionResult>;
}
