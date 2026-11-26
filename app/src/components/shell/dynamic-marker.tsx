import { connection } from "next/server";
import { Suspense } from "react";

async function Connection() {
  await connection();
  return null;
}

/**
 * Renders nothing. A page whose link-preview metadata is read at request time (from the chain)
 * while everything else prerenders has to say that this is intended; this is how.
 */
export function DynamicMarker() {
  return (
    <Suspense>
      <Connection />
    </Suspense>
  );
}
