import { describe, expect, it } from 'vitest';
import {
  extractDisclosedAttributes,
  presentationMatchesNonce,
  unwrapPresentation,
} from './disclosed.ts';

const NONCE = 'ab'.repeat(32);

describe('presentation binding', () => {
  it('matches the hex nonce web-sdk writes into request JSON', () => {
    const presentation = {
      presentationContext: { given: [{ label: 'Nonce', context: NONCE }] },
    };
    expect(presentationMatchesNonce(presentation, NONCE)).toBe(true);
    expect(presentationMatchesNonce(presentation, 'cd'.repeat(32))).toBe(false);
    expect(presentationMatchesNonce({}, NONCE)).toBe(false);
  });

  it('unwraps the wallet envelope before looking', () => {
    const inner = { presentationContext: { given: [{ label: 'Nonce', context: NONCE }] } };
    const wrapped = { verifiablePresentationJson: JSON.stringify(inner) };
    expect(unwrapPresentation(wrapped)).toEqual(inner);
    expect(presentationMatchesNonce(wrapped, NONCE)).toBe(true);
  });
});

describe('disclosed attributes', () => {
  it('keeps a country code and drops every other revealed field', () => {
    const presentation = {
      verifiableCredential: [
        {
          credentialSubject: {
            firstName: 'Ada',
            nationalId: 'should-never-be-stored',
            countryOfResidence: 'ng',
          },
        },
        { attributeTag: 'countryOfResidence', attributeValue: 'NG' },
        { attributeTag: 'dob', attributeValue: '19900101' },
      ],
    };
    expect(extractDisclosedAttributes(presentation)).toEqual({ countryOfResidence: 'NG' });
  });

  it('drops a country value that is not an alpha-2 code', () => {
    expect(extractDisclosedAttributes({ countryOfResidence: 'Nigeria' })).toEqual({});
  });
});
