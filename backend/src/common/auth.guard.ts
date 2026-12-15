import { CanActivate, ExecutionContext, ForbiddenException, Inject, Injectable, SetMetadata, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import { eq } from 'drizzle-orm';
import type { Db } from '../db/client';
import { DB } from '../db/db.module';
import { users } from '../db/schema';

export const PUBLIC = 'isPublic';
export const Public = () => SetMetadata(PUBLIC, true);

export type AuthInfo = { sub: string; role: 'admin' | 'operador' | 'consulta' };

/**
 * Guard global: exige JWT salvo en rutas @Public y deja al rol "consulta" solo leer.
 * El rol y el estado se leen de la base en cada pedido: si un administrador desactiva
 * a un usuario o le cambia el perfil, el cambio rige enseguida y no al vencer el token.
 */
@Injectable()
export class AuthGuard implements CanActivate {
  constructor(private readonly jwt: JwtService, private readonly reflector: Reflector, @Inject(DB) private readonly db: Db) {}

  async canActivate(ctx: ExecutionContext) {
    if (this.reflector.getAllAndOverride<boolean>(PUBLIC, [ctx.getHandler(), ctx.getClass()])) return true;
    const req = ctx.switchToHttp().getRequest();
    const [type, token] = (req.headers.authorization ?? '').split(' ');
    if (type !== 'Bearer' || !token) throw new UnauthorizedException();
    let sub: string;
    try {
      sub = (await this.jwt.verifyAsync<{ sub: string }>(token)).sub;
    } catch {
      throw new UnauthorizedException();
    }
    const [user] = await this.db.select({ role: users.role, active: users.active }).from(users).where(eq(users.id, sub));
    if (!user?.active) throw new UnauthorizedException();
    const auth: AuthInfo = { sub, role: user.role };
    req.auth = auth;
    if (req.method !== 'GET' && auth.role === 'consulta') throw new ForbiddenException('Tu perfil es de solo lectura');
    return true;
  }
}
