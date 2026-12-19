declare module "heic-decode" {
  type Photo = { width: number; height: number; data: Uint8ClampedArray };
  type Photos = { width: number; height: number; decode: () => Promise<Photo> }[] & { dispose: () => void };
  const decoder: { all: (options: { buffer: Uint8Array }) => Promise<Photos> };
  export default decoder;
}
