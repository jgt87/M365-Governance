# Third-party notices

## PnP script samples (method only, no code copied)
The collection methods in `server/modules/sharepoint/collectors/` follow these samples from
https://github.com/pnp/script-samples, licensed under the MIT License,
Copyright (c) Microsoft Corporation and the PnP community:

- `spo-audit-sharing-links`: find sharing links through the hidden `SharingLinks.*` site groups (`links.ts`).
- `spo-get-everyone-everyoneexceptexternalusers`: find "Everyone" and "Everyone except external users" grants by their claims (`broad.ts`).
- `spo-report-sensitivity-label-coverage`: count labelled files with the `InformationProtectionLabelId` search refiner (`labels.ts`).

## Microsoft product names
`shared/modules/licenses/skuNames.json` is derived from "Product names and service plan
identifiers for licensing" (the CSV linked from that Microsoft Entra documentation page,
https://github.com/MicrosoftDocs/entra-docs), licensed under the MIT License,
Copyright (c) Microsoft Corporation. Only the product id, code and display name are kept;
`npm run skus` makes the copy again.

## Shared UI kit
`src/styles/kit/` holds copies of a shared UI kit. Its icons come from Lucide (ISC License);
the licence texts are in `src/styles/kit/` next to the files.
