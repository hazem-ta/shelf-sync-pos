import {
  BadRequestException,
  Controller,
  ForbiddenException,
  Get,
  Inject,
  Post,
  Query,
  Req,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiBearerAuth, ApiBody, ApiConsumes, ApiTags } from '@nestjs/swagger';
import type { AuthenticatedRequest } from '../auth/auth.types';
import { ClerkAuthGuard } from '../auth/clerk-auth.guard';
import { RateLimitGuard } from '../auth/rate-limit.guard';
import { TenantGuard } from '../tenants/tenant.guard';
import { type StorageAssetPurpose, StorageService } from './storage.service';

interface UploadedFilePayload {
  buffer?: Buffer;
  size?: number;
  mimetype?: string;
}

@ApiTags('storage')
@ApiBearerAuth()
@Controller('storage')
@UseGuards(ClerkAuthGuard, TenantGuard, RateLimitGuard)
export class StorageController {
  constructor(
    @Inject(StorageService) private readonly storageService: StorageService,
  ) {}

  @Post('upload')
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      properties: {
        file: { type: 'string', format: 'binary' },
      },
    },
  })
  @UseInterceptors(
    FileInterceptor('file', {
      limits: { fileSize: 2 * 1024 * 1024 },
    }),
  )
  async uploadAsset(
    @Req() req: AuthenticatedRequest,
    @Query('purpose') rawPurpose: string | undefined,
    @UploadedFile() file: UploadedFilePayload | undefined,
  ): Promise<{ objectKey: string; url: string | null; contentType: string }> {
    const purpose: StorageAssetPurpose =
      rawPurpose === 'logos' || rawPurpose === 'products'
        ? rawPurpose
        : (() => {
            throw new BadRequestException(
              'قيمة purpose يجب أن تكون logos أو products',
            );
          })();

    const requiredPermission =
      purpose === 'logos' ? 'settings:manage' : 'catalog:manage';
    if (!req.auth?.permissions.has(requiredPermission)) {
      throw new ForbiddenException('لا تملك صلاحية رفع هذا النوع من الملفات');
    }

    if (!file?.buffer) {
      throw new BadRequestException('يرجى إرفاق ملف صورة في الحقل file');
    }

    return this.storageService.uploadImage(
      req.tenant!.id,
      purpose,
      file.buffer,
    );
  }

  @Get('url')
  async getPresignedUrl(
    @Req() req: AuthenticatedRequest,
    @Query('key') key: string | undefined,
  ): Promise<{ url: string | null }> {
    if (!key) {
      throw new BadRequestException('معرف الملف key مطلوب');
    }

    const url = await this.storageService.getPresignedUrl(req.tenant!.id, key);
    return { url };
  }
}
