const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/**
 * Whether `id` is one a kept picture, clip or font has. In a file of its
 * own: code that runs in the browser asks it too, and files.ts brings the
 * font reader and its unzipping with it.
 */
export const isFileId = (id: string) => UUID.test(id);
