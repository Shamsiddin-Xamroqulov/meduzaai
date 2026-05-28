import { Injectable, InternalServerErrorException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { v2 as cloudinary } from 'cloudinary';
import { config as dotenvConfig } from 'dotenv';
import { resolve } from 'path';

type UpsertImageInput = {
  publicId: string;
  file: string;
  folder?: string;
};

type CloudinaryImageResult = {
  secureUrl: string;
  publicId: string;
};

@Injectable()
export class CloudinaryService {
  constructor(private readonly configService: ConfigService) {}

  private ensureConfigured() {
    const pickFirstNonEmpty = (...values: Array<string | undefined>) =>
      values.map((value) => (value ?? '').trim()).find((value) => value.length > 0) ?? '';

    const dotenvCandidates = [
      resolve(process.cwd(), '.env'),
      resolve(__dirname, '../../../.env'),
      resolve(__dirname, '../../../../.env'),
      '.env',
    ];
    let parsedEnv: Record<string, string> = {};
    for (const envPath of dotenvCandidates) {
      const result = dotenvConfig({ path: envPath });
      if (result.parsed && Object.keys(result.parsed).length > 0) {
        parsedEnv = { ...parsedEnv, ...result.parsed };
      }
    }

    const cloudinaryUrl = pickFirstNonEmpty(
      this.configService.get<string>('CLOUDINARY_URL'),
      process.env.CLOUDINARY_URL,
      parsedEnv.CLOUDINARY_URL,
    );
    if (cloudinaryUrl) {
      cloudinary.config({ secure: true, cloudinary_url: cloudinaryUrl });
      return;
    }

    const cloudName = pickFirstNonEmpty(
      this.configService.get<string>('CLOUDINARY_CLOUD_NAME'),
      process.env.CLOUDINARY_CLOUD_NAME,
      parsedEnv.CLOUDINARY_CLOUD_NAME,
      process.env.CLOUD_NAME,
    );
    const apiKey = pickFirstNonEmpty(
      this.configService.get<string>('CLOUDINARY_API_KEY'),
      process.env.CLOUDINARY_API_KEY,
      parsedEnv.CLOUDINARY_API_KEY,
      process.env.API_KEY,
    );
    const apiSecret = pickFirstNonEmpty(
      this.configService.get<string>('CLOUDINARY_API_SECRET'),
      process.env.CLOUDINARY_API_SECRET,
      parsedEnv.CLOUDINARY_API_SECRET,
      process.env.API_SECRET,
    );

    if (!cloudName || !apiKey || !apiSecret) {
      const present = {
        CLOUDINARY_URL: Boolean(process.env.CLOUDINARY_URL ?? parsedEnv.CLOUDINARY_URL),
        CLOUDINARY_CLOUD_NAME: Boolean(process.env.CLOUDINARY_CLOUD_NAME ?? parsedEnv.CLOUDINARY_CLOUD_NAME),
        CLOUDINARY_API_KEY: Boolean(process.env.CLOUDINARY_API_KEY ?? parsedEnv.CLOUDINARY_API_KEY),
        CLOUDINARY_API_SECRET: Boolean(process.env.CLOUDINARY_API_SECRET ?? parsedEnv.CLOUDINARY_API_SECRET),
      };
      throw new InternalServerErrorException(
        `Cloudinary env variables are missing. Set CLOUDINARY_URL or CLOUDINARY_CLOUD_NAME/CLOUDINARY_API_KEY/CLOUDINARY_API_SECRET. Present now: ${JSON.stringify(present)}`,
      );
    }

    cloudinary.config({
      cloud_name: cloudName,
      api_key: apiKey,
      api_secret: apiSecret,
    });
  }

  async createImage(input: UpsertImageInput): Promise<CloudinaryImageResult> {
    try {
      this.ensureConfigured();
      const uploaded = await cloudinary.uploader.upload(input.file, {
        public_id: input.publicId,
        folder: input.folder,
        resource_type: 'image',
        overwrite: false,
      });
      return {
        secureUrl: uploaded.secure_url,
        publicId: uploaded.public_id,
      };
    } catch (error) {
      throw new InternalServerErrorException(
        `Cloudinary create failed: ${error instanceof Error ? error.message : 'unknown error'}`,
      );
    }
  }

  async updateImage(input: UpsertImageInput): Promise<CloudinaryImageResult> {
    try {
      this.ensureConfigured();
      const uploaded = await cloudinary.uploader.upload(input.file, {
        public_id: input.publicId,
        folder: input.folder,
        resource_type: 'image',
        overwrite: true,
        invalidate: true,
      });
      return {
        secureUrl: uploaded.secure_url,
        publicId: uploaded.public_id,
      };
    } catch (error) {
      throw new InternalServerErrorException(
        `Cloudinary update failed: ${error instanceof Error ? error.message : 'unknown error'}`,
      );
    }
  }

  async deleteImage(publicId: string): Promise<void> {
    try {
      this.ensureConfigured();
      await cloudinary.uploader.destroy(publicId, {
        resource_type: 'image',
        invalidate: true,
      });
    } catch (error) {
      throw new InternalServerErrorException(
        `Cloudinary delete failed: ${error instanceof Error ? error.message : 'unknown error'}`,
      );
    }
  }
}
