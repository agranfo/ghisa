declare module 'mammoth' {
  export interface MammothResult<T> {
    value: T;
    messages: Array<{ type: string; message: string }>;
  }
  export function convertToHtml(input: { arrayBuffer: ArrayBuffer }): Promise<MammothResult<string>>;
  export function extractRawText(input: { arrayBuffer: ArrayBuffer }): Promise<MammothResult<string>>;
  const mammoth: {
    convertToHtml: typeof convertToHtml;
    extractRawText: typeof extractRawText;
  };
  export default mammoth;
}
