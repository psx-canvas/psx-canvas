/**
 * Whether the on-screen preview should be scaled smoothly: true when the texture is being shrunk, i.e. a
 * texel covers less than one device pixel. Nearest-neighbour would skip texels there and look grainy.
 * At 1:1 and above it stays off so texels are crisp squares.
 */
export const smoothPreview = (zoom: number, devicePixelRatio = 1) => zoom * devicePixelRatio < 1
