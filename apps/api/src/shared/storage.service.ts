import {
  CreateBucketCommand,
  DeleteObjectsCommand,
  GetObjectCommand,
  HeadBucketCommand,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import { Injectable, type OnModuleInit } from '@nestjs/common';
import { sharedConfig } from './config.js';

/** Arquivos fora do banco: o conteúdo pedido, enquanto espera na fila, e o PDF pronto. */
@Injectable()
export class StorageService implements OnModuleInit {
  private readonly bucket = sharedConfig().S3_BUCKET;
  private readonly client = new S3Client({
    endpoint: sharedConfig().S3_ENDPOINT,
    region: sharedConfig().S3_REGION,
    forcePathStyle: true,
    credentials: {
      accessKeyId: sharedConfig().S3_ACCESS_KEY,
      secretAccessKey: sharedConfig().S3_SECRET_KEY,
    },
  });

  static input = (id: string): string => `inputs/${id}.json.gz`;
  static pdf = (id: string): string => `pdfs/${id}.pdf`;

  async onModuleInit(): Promise<void> {
    const Bucket = this.bucket;
    const exists = () => this.client.send(new HeadBucketCommand({ Bucket }));
    try {
      await exists();
    } catch {
      // A API e os geradores sobem juntos: se outro criou primeiro, está tudo certo.
      await this.client.send(new CreateBucketCommand({ Bucket })).catch(exists);
    }
  }

  async put(Key: string, Body: Uint8Array, ContentType: string): Promise<void> {
    await this.client.send(new PutObjectCommand({ Bucket: this.bucket, Key, Body, ContentType }));
  }

  async get(Key: string): Promise<Uint8Array> {
    const { Body } = await this.client.send(new GetObjectCommand({ Bucket: this.bucket, Key }));
    return Body!.transformToByteArray();
  }

  /** Apagar o que não existe não é erro no S3. Aceita até 1.000 arquivos por vez. */
  async remove(keys: string[]): Promise<void> {
    if (!keys.length) return;
    const { Errors } = await this.client.send(
      new DeleteObjectsCommand({
        Bucket: this.bucket,
        Delete: { Objects: keys.map((Key) => ({ Key })), Quiet: true },
      }),
    );
    if (Errors?.length) throw new Error(`${Errors.length} arquivos não foram apagados: ${Errors[0]!.Code}`);
  }
}
