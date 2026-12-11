import { CanActivate, ExecutionContext, ForbiddenException, Injectable, SetMetadata, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';

export const PUBLIC = 'isPublic';
export const Public = () => SetMetadata(PUBLIC, true);

export type AuthInfo = { sub: string; role: 'admin' | 'operador' | 'consulta' };

/** Guard global: exige JWT salvo en rutas @Public y deja al rol "consulta" solo leer. */
@Injectable()
export class AuthGuard implements CanActivate {
  constructor(private readonly jwt: JwtService, private readonly reflector: Reflector) {}

  async canActivate(ctx: ExecutionContext) {
    if (this.reflector.getAllAndOverride<boolean>(PUBLIC, [ctx.getHandler(), ctx.getClass()])) return true;
    const req = ctx.switchToHttp().getRequest();
    const [type, token] = (req.headers.authorization ?? '').split(' ');
    if (type !== 'Bearer' || !token) throw new UnauthorizedException();
    let auth: AuthInfo;
    try {
      auth = await this.jwt.verifyAsync(token);
    } catch {
      throw new UnauthorizedException();
    }
    req.auth = auth;
    if (req.method !== 'GET' && auth.role === 'consulta') throw new ForbiddenException('Tu perfil es de solo lectura');
    return true;
  }
}
