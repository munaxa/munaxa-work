import {
  DeleteObjectsCommand,
  ListObjectVersionsCommand,
  type ObjectIdentifier,
  type S3Client,
} from '@aws-sdk/client-s3';

/** Erases every stored object (every version) under a prefix; the number erased. */
export type PrefixEraser = (prefix: string) => Promise<number>;

/** The versions and delete markers of one listing page that are under the prefix. */
const identifiersOf = (
  page: {
    Versions?: { Key?: string; VersionId?: string }[];
    DeleteMarkers?: { Key?: string; VersionId?: string }[];
  },
  prefix: string,
): ObjectIdentifier[] =>
  [...(page.Versions ?? []), ...(page.DeleteMarkers ?? [])].flatMap((entry) =>
    entry.Key?.startsWith(prefix) === true ? [{ Key: entry.Key, VersionId: entry.VersionId }] : [],
  );

/** Erases a list of object versions, a thousand at a time; refuses a partial answer. */
const eraseAll = async (
  client: S3Client,
  bucket: string,
  objects: readonly ObjectIdentifier[],
): Promise<void> => {
  for (let start = 0; start < objects.length; start += 1_000) {
    const batch = objects.slice(start, start + 1_000);
    const answer = await client.send(
      new DeleteObjectsCommand({ Bucket: bucket, Delete: { Objects: batch, Quiet: true } }),
    );
    if ((answer.Errors?.length ?? 0) > 0) throw new Error('Some objects were not erased');
  }
};

/** Every version and delete marker under a tenant's prefix, page by page. */
export const s3Eraser =
  (client: S3Client, bucket: string): PrefixEraser =>
  async (prefix) => {
    if (!/^tenants\/[0-9a-f-]{36}\/$/i.test(prefix)) throw new Error('Not a tenant prefix');
    let erased = 0;
    let markers: { KeyMarker?: string; VersionIdMarker?: string } = {};
    for (;;) {
      const page = await client.send(
        new ListObjectVersionsCommand({ Bucket: bucket, Prefix: prefix, ...markers }),
      );
      const objects = identifiersOf(page, prefix);
      await eraseAll(client, bucket, objects);
      erased += objects.length;
      if (page.IsTruncated !== true || page.NextKeyMarker === undefined) return erased;
      markers = { KeyMarker: page.NextKeyMarker, VersionIdMarker: page.NextVersionIdMarker };
    }
  };
