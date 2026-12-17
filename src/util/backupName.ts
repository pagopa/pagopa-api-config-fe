/** The backup blob is stored under the folder of its table: the user only needs the file name. */
export const backupFileName = (blobName: string): string => blobName.slice(blobName.lastIndexOf("/") + 1);
