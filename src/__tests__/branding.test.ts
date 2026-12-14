import { describe, expect, it } from 'vitest';
import { BUILD_BRAND, defaultBranding, onePhysicsBranding, unmBranding } from '../branding';

describe('built-in report branding', () => {
  it('defaults to One Physics unless built with VITE_BRAND=unm', () => {
    expect(BUILD_BRAND).toBe('onephysics');
    expect(defaultBranding()).toEqual(onePhysicsBranding());
  });

  it('UNM branding carries its own logos and colors', () => {
    const b = unmBranding();
    expect(b.companyName).toBe('The University of New Mexico');
    expect(b.primary).toBe('#ba0c2f');
    expect(b.logo).toBeTruthy();
    expect(b.logoOnDark).toBeTruthy();
    expect(b.logo).not.toBe(onePhysicsBranding().logo);
  });
});
