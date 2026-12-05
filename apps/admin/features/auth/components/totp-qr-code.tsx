'use client';

import QRCode from 'qrcode';
import { useEffect, useState, type JSX } from 'react';

import { Skeleton } from '@zappyo/ui';

type TotpQrCodeProps = {
  /** The `otpauth://` link from the enrolment answer. */
  otpauthUrl: string;
};

const SIZE_PX = 192;

/**
 * The enrolment QR code, drawn in the browser from the `otpauth://` link (the secret never leaves this
 * page). It is an SVG in a `data:` image, which the CSP allows, so no HTML is injected. Always dark on
 * white, as authenticator apps expect, in both themes.
 */
export function TotpQrCode({ otpauthUrl }: TotpQrCodeProps): JSX.Element {
  const [source, setSource] = useState<string | null>(null);

  useEffect(() => {
    let current = true;
    void QRCode.toString(otpauthUrl, { type: 'svg', margin: 2, errorCorrectionLevel: 'M' }).then(
      (svg) => {
        if (current) {
          setSource(`data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`);
        }
      },
    );
    return () => {
      current = false;
    };
  }, [otpauthUrl]);

  if (source === null) {
    return <Skeleton className="size-48 rounded-md" />;
  }
  return (
    // A data: image drawn here: next/image has nothing to optimise.
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={source}
      width={SIZE_PX}
      height={SIZE_PX}
      alt="QR code to scan with your authenticator app"
      className="size-48 rounded-md bg-white"
    />
  );
}
