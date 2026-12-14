import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import type { BlobServiceClient } from '@azure/storage-blob';
import type { ImageMedia, ImageStore } from '../ports';

export class LocalImageStore implements ImageStore {
  constructor(private readonly root: string) {}

  async put(key: string, data: Buffer): Promise<void> {
    const path = join(this.root, key);
    await mkdir(dirname(path), { recursive: true });
    await writeFile(path, data);
  }

  get(key: string): Promise<Buffer> {
    return readFile(join(this.root, key));
  }
}

/** Azure Blob Storage. In Azure the container app uses its managed identity (no key in config). */
export class AzureImageStore implements ImageStore {
  constructor(
    private readonly client: BlobServiceClient,
    private readonly container: string,
  ) {}

  async put(key: string, data: Buffer, media: ImageMedia): Promise<void> {
    await this.client
      .getContainerClient(this.container)
      .getBlockBlobClient(key)
      .uploadData(data, {
        blobHTTPHeaders: { blobContentType: media },
      });
  }

  async get(key: string): Promise<Buffer> {
    return this.client.getContainerClient(this.container).getBlockBlobClient(key).downloadToBuffer();
  }
}
