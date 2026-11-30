import { GetObjectCommand, type S3Client } from '@aws-sdk/client-s3';
import { createPresignedPost } from '@aws-sdk/s3-presigned-post';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { currentTenantId, uuidV7 } from '@work/kernel';
import type {
  SignedUrlRequest,
  StorageAccessPort,
  UploadSlot,
  UploadSlotRequest,
} from '@work/documents';

/**
 * Document files in Amazon S3 (H-6).
 *
 * **Every key belongs to one tenant.** Keys are `tenants/<tenant>/documents/<id>`, minted here and
 * never chosen by a caller, and a key outside the tenant in context is never signed. A version row
 * that names another company's key (typed in by hand, say) therefore yields no URL, which is what
 * keeps the opaque `storageReference` from becoming a way to read across tenants.
 *
 * **Short-lived, single-purpose links.** Downloads are presigned GETs that force
 * `Content-Disposition: attachment`, so a file can never render as a page on the bucket's origin.
 * Uploads are presigned POST policies fixed to one key, one content type and a size range, with
 * server-side encryption required; the browser sends the bytes straight to S3 and this API never
 * holds them.
 *
 * Credentials are the SDK's own resolution (the ECS task role). The bucket itself must block all
 * public access and enforce TLS; that is infrastructure, described in the H-6 report.
 */

export interface S3DocumentStorageOptions {
  readonly bucket: string;
  readonly maxUploadBytes: number;
  readonly kmsKeyId?: string;
  /** Injected for tests; the kernel's tenant context otherwise. */
  readonly tenantId?: () => string;
  readonly newId?: () => string;
}

const UPLOAD_LIFETIME_SECONDS = 300;

export const tenantPrefix = (tenantId: string): string => `tenants/${tenantId}/`;

export class S3DocumentStorage implements StorageAccessPort {
  public readonly available = true;
  readonly #tenantId: () => string;
  readonly #newId: () => string;

  public constructor(
    private readonly client: S3Client,
    private readonly options: S3DocumentStorageOptions,
  ) {
    this.#tenantId = options.tenantId ?? currentTenantId;
    this.#newId = options.newId ?? uuidV7;
  }

  public async signedUrl(request: SignedUrlRequest): Promise<string | undefined> {
    if (!request.storageReference.startsWith(tenantPrefix(this.#tenantId()))) return undefined;

    return getSignedUrl(
      this.client,
      new GetObjectCommand({
        Bucket: this.options.bucket,
        Key: request.storageReference,
        ResponseContentDisposition: 'attachment',
      }),
      { expiresIn: request.expiresInSeconds },
    );
  }

  public async uploadSlot(request: UploadSlotRequest): Promise<UploadSlot | undefined> {
    const storageReference = `${tenantPrefix(this.#tenantId())}documents/${this.#newId()}`;
    const encryption: Record<string, string> =
      this.options.kmsKeyId === undefined
        ? { 'x-amz-server-side-encryption': 'AES256' }
        : {
            'x-amz-server-side-encryption': 'aws:kms',
            'x-amz-server-side-encryption-aws-kms-key-id': this.options.kmsKeyId,
          };
    const fields = { 'Content-Type': request.declaredMediaType, ...encryption };

    const post = await createPresignedPost(this.client, {
      Bucket: this.options.bucket,
      Key: storageReference,
      Fields: fields,
      Conditions: [
        ['content-length-range', 1, this.options.maxUploadBytes],
        ...Object.entries(fields).map(([name, value]) => ({ [name]: value })),
      ],
      Expires: UPLOAD_LIFETIME_SECONDS,
    });

    return {
      storageReference,
      url: post.url,
      fields: post.fields,
      expiresInSeconds: UPLOAD_LIFETIME_SECONDS,
      maxBytes: this.options.maxUploadBytes,
    };
  }
}
