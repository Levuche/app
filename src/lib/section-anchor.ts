/*
 * The name a section is linked to by (#6): the one its creator gave it (a
 * heading's "Name for links"), else one made from its id, which stays the
 * same however the section is moved, renamed or edited, so a printed QR code
 * keeps working. Pages of a site with several pages carry the made ones
 * (pageBlocks' `anchors`).
 */

/** The made name: `s-` and the first letters and digits of the id. */
export const madeAnchor = (blockId: string) =>
  `s-${blockId
    .replace(/[^A-Za-z0-9]/g, '')
    .slice(0, 10)
    .toLowerCase()}`;
