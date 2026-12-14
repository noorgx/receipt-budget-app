# 1. One repo: Expo app, API, shared core and contracts

Date: 2026-12-14. Status: accepted.

## Decision

npm workspaces with four packages:

- `packages/core`: pure TypeScript rules both sides need (money in cents, amount parsing, review checks, budget pace, sync merge). Property tests (fast-check) for the merge: any order, same result.
- `packages/contracts`: zod schemas for every API body and for the model's structured output. The API validates requests and builds its OpenAPI file from them; the app parses every response with them.
- `apps/api`: Node 24 service, hexagonal (ports for the extractor and image store; adapters picked in `container.ts`).
- `apps/mobile`: Expo SDK 58 app (expo-router, native tabs).

## Why

A field renamed on one side fails type checks on the other in the same commit. The contract is also exported (`contracts/openapi.json`) and diffed in CI.

## Options not taken

Separate repos with a published client package: more release work for one team.
