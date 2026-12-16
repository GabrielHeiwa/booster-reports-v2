import {
  Body,
  Controller,
  Get,
  HttpCode,
  Post,
  Res,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import type { Response } from 'express';
import { OAuth2Client } from 'google-auth-library';
import { z } from 'zod';
import type { LimitStatus } from '../pdfs/limits.service.js';
import { PdfsService } from '../pdfs/pdfs.service.js';
import { apiConfig } from '../shared/config.js';
import { PrismaService } from '../shared/prisma.service.js';
import { ZodPipe } from '../shared/zod.pipe.js';
import { cookieOptions, CurrentVisitor, SESSION_COOKIE, type Visitor } from './visitor.js';

const SESSION_AGE = 7 * 24 * 3_600_000;
const googleLogin = z.object({ credential: z.string().min(1).max(5_000) });

interface SessionView {
  user: { name: string; email: string; picture: string | null } | null;
  limit: LimitStatus;
  /** `null` quando o login ainda não foi configurado no servidor. */
  googleClientId: string | null;
}

@Controller()
export class AuthController {
  private readonly google = new OAuth2Client();

  constructor(
    private readonly prisma: PrismaService,
    private readonly jwt: JwtService,
    private readonly pdfs: PdfsService,
  ) {}

  @Get('session')
  async session(@CurrentVisitor() visitor: Visitor): Promise<SessionView> {
    const user = visitor.userId
      ? await this.prisma.user.findUnique({
          where: { id: visitor.userId },
          select: { name: true, email: true, picture: true },
        })
      : null;
    return {
      user,
      limit: await this.pdfs.limitStatus(visitor),
      googleClientId: apiConfig().GOOGLE_CLIENT_ID || null,
    };
  }

  @Post('auth/google')
  @HttpCode(204)
  async login(
    @Body(new ZodPipe(googleLogin)) { credential }: z.infer<typeof googleLogin>,
    @Res({ passthrough: true }) response: Response,
  ): Promise<void> {
    const audience = apiConfig().GOOGLE_CLIENT_ID;
    if (!audience) throw new ServiceUnavailableException('O login ainda não foi configurado neste servidor.');
    const payload = await this.google
      .verifyIdToken({ idToken: credential, audience })
      .then((ticket) => ticket.getPayload())
      .catch(() => undefined);
    if (!payload?.email || !payload.email_verified) {
      throw new UnauthorizedException('O Google não confirmou este acesso. Tente entrar de novo.');
    }
    const profile = {
      email: payload.email,
      name: payload.name ?? payload.email,
      picture: payload.picture ?? null,
    };
    const { id } = await this.prisma.user.upsert({
      where: { googleId: payload.sub },
      create: { googleId: payload.sub, ...profile },
      update: profile,
    });
    response.cookie(SESSION_COOKIE, this.jwt.sign({ sub: id }), cookieOptions(SESSION_AGE));
  }

  @Post('auth/logout')
  @HttpCode(204)
  logout(@Res({ passthrough: true }) response: Response): void {
    response.clearCookie(SESSION_COOKIE, { path: '/' });
  }
}
