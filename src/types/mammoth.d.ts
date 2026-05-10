declare module "mammoth/mammoth.browser" {
  type MammothImage = {
    read: (encoding: "base64") => Promise<string>;
    contentType: string;
  };

  export const images: {
    inline: (
      handler: (image: MammothImage) => Promise<{ src: string }>
    ) => unknown;
  };

  export const transforms: {
    run?: (transform: (run: { children?: any[] }) => unknown) => unknown;
    paragraph?: (
      transform: (paragraph: {
        children?: any[];
        pageBreakBefore?: boolean;
        styleName?: string;
      }) => unknown
    ) => unknown;
  };

  export function convertToHtml(
    input: { arrayBuffer: ArrayBuffer },
    options?: {
      convertImage?: unknown;
      transformDocument?: unknown;
    }
  ): Promise<{ value: string; messages: unknown[] }>;
}
