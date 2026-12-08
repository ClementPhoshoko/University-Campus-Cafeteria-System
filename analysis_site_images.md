# Analysis: Site Images in "Top Sites by Net Collected" Report

## Current State

The "Net collected by site" PDF report displays:
- Site name
- Net collected amount
- Number of orders
- Share percentage

But **no site images/logos** are displayed.

## Backend Capabilities

The server already has infrastructure for site images:

1. **Database field**: `sites` table has `cover_image_url` field
2. **Asset configuration** (from `assetUrl.js`):
   ```javascript
   ASSET_ENTITY_PATHS = {
     vendors: { table: 'vendors', field: 'logo_url' },
     sites: { table: 'sites', field: 'cover_image_url' },  // ← sites have cover images!
     buildings: { table: 'buildings', field: 'cover_image_url' },
     ...
   }
   ```
3. **Image resolution function**: `resolveAssetUrl(path, options)` - returns signed URLs for cover images
4. **IMAGE_SIZES presets**: icon (96px), thumb (160px), card (320px), hero (640px)

## What Needs to Be Fixed

The "Net collected by site" report needs to:
1. Fetch `cover_image_url` for each site in the `bySite` data
2. Resolve the signed URL using `resolveAssetUrl()`
3. Include the URL in the report data sent to the PDF template
4. Update the PDF template to display the images

## Implementation Plan

### Backend Changes (Server-side)

Modify the report generation to include resolved cover image URLs for sites.

### Client Changes (PDF Template)

Update `adminReport.js` email template to display the site images alongside the net collected data.

## Data Flow

1. **Database**: `sites` table has `cover_image_url` (e.g., `aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa.webp`)
2. **Server**: `resolveAssetUrl(cover_image_url, { size: 'icon' })` → returns signed URL
3. **PDF data**: `bySite` entries include `cover_image_url` (resolved) or fallback
4. **PDF template**: `<img src={cover_image_url} />` displayed alongside site name

## Simple Backend Fix

Add site cover image URLs to the `bySite` report data using the existing `resolveAssetUrl` function.

This requires:
1. Importing `resolveAssetUrl` in the report controller/service
2. Fetching site data with `cover_image_url`
3. Resolving the URLs using `resolveAssetUrl`
4. Including them in the report data sent to the PDF template