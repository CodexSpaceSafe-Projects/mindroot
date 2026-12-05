/** Only embedded raster images may be loaded automatically from document data. */
export function isEmbeddedRasterImage(src: unknown): src is string {
  return typeof src === 'string' && /^data:image\/(?:png|jpeg|gif|webp);base64,/i.test(src)
}
