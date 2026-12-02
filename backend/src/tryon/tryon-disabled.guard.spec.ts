import { ServiceUnavailableException } from '@nestjs/common';
import { TryOnDisabledGuard } from './tryon-disabled.guard';

describe('TryOnDisabledGuard', () => {
  it('disables the endpoint before multipart parsing or provider work', () => {
    const guard = new TryOnDisabledGuard();

    expect(() => guard.canActivate()).toThrow(ServiceUnavailableException);
  });
});
