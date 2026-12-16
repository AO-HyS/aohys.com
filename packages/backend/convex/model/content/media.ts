import {
  assertWritableMediaStorageProvider,
  validateArchiveMedia,
  validateCreateMediaMetadata,
  validateDeleteMedia,
  validateSelectMediaForPublic,
  type MediaMetadataSnapshot,
} from "@aohys/domain";
import { runBoundaryEffect } from "@aohys/effect-convex";
import { v, type ObjectType } from "convex/values";
import { Effect } from "effect";
import type { Doc } from "../../_generated/dataModel.js";
import type { MutationCtx } from "../../_generated/server.js";
import {
  localeValidator,
  mediaStatusValidator,
  mediaUsageValidator,
  writableMediaStorageProviderValidator,
} from "../../lib/validators.js";
import { withinLimit } from "./shared.js";

export const createMediaMetadataArgs = {
  storageProvider: writableMediaStorageProviderValidator,
  storageKey: v.string(),
  publicUrl: v.optional(v.string()),
  altText: v.string(),
  contentId: v.optional(v.string()),
  usage: mediaUsageValidator,
  status: mediaStatusValidator,
  locale: v.optional(localeValidator),
  selectedForPublic: v.optional(v.boolean()),
};

export const createMediaMetadataReturns = v.object({
  mediaId: v.id("mediaMetadata"),
  updatedAt: v.number(),
});

export const projectMediaArgs = {
  mediaId: v.id("mediaMetadata"),
  contentId: v.string(),
};

export const updateMediaReturns = v.object({
  mediaId: v.id("mediaMetadata"),
  updatedAt: v.number(),
});

export const deleteMediaReturns = v.object({
  mediaId: v.id("mediaMetadata"),
  deletedAt: v.number(),
});

async function listSiblingMedia(ctx: MutationCtx, contentId: string) {
  const siblingMedia = await ctx.db
    .query("mediaMetadata")
    .withIndex("by_content_id_and_usage", (query) =>
      query.eq("contentId", contentId),
    )
    .take(101);
  return withinLimit(siblingMedia, 100, "Project media selection");
}

function toMediaSnapshot(item: Doc<"mediaMetadata">): MediaMetadataSnapshot {
  return {
    id: item._id,
    contentId: item.contentId,
    storageProvider: item.storageProvider,
    status: item.status,
    selectedForPublic: item.selectedForPublic,
    selectedForPublicAt: item.selectedForPublicAt,
  };
}

export async function createMediaMetadataHandler(
  ctx: MutationCtx,
  args: ObjectType<typeof createMediaMetadataArgs>,
) {
  const now = Date.now();
  const siblingMedia =
    args.selectedForPublic && args.contentId
      ? await listSiblingMedia(ctx, args.contentId)
      : [];

  const validation = await runBoundaryEffect(
    assertWritableMediaStorageProvider(args.storageProvider).pipe(
      Effect.flatMap((storageProvider) =>
        validateCreateMediaMetadata({
          storageProvider,
          storageKey: args.storageKey,
          altText: args.altText,
          contentId: args.contentId,
          selectedForPublic: args.selectedForPublic,
          siblings: siblingMedia.map(toMediaSnapshot),
        }),
      ),
    ),
    { mode: "transaction" },
  );

  if (validation.deselectSiblingIds.length > 0) {
    const deselectSet = new Set(validation.deselectSiblingIds);
    await Promise.all(
      siblingMedia
        .filter((item) => deselectSet.has(item._id))
        .map((item) =>
          ctx.db.patch("mediaMetadata", item._id, {
            selectedForPublic: false,
            selectedForPublicAt: undefined,
            updatedAt: now,
          }),
        ),
    );
  }

  const mediaId = await ctx.db.insert("mediaMetadata", {
    ...args,
    storageProvider: validation.storageProvider,
    ...(args.selectedForPublic ? { selectedForPublicAt: now } : {}),
    createdAt: now,
    updatedAt: now,
  });
  return { mediaId, updatedAt: now };
}

export async function selectMediaForPublicHandler(
  ctx: MutationCtx,
  args: ObjectType<typeof projectMediaArgs>,
) {
  const now = Date.now();
  const selectedMedia = await ctx.db.get("mediaMetadata", args.mediaId);
  const siblingMedia = await listSiblingMedia(ctx, args.contentId);

  const decision = await runBoundaryEffect(
    validateSelectMediaForPublic({
      media: selectedMedia ? toMediaSnapshot(selectedMedia) : null,
      contentId: args.contentId,
      siblings: siblingMedia.map(toMediaSnapshot),
    }),
    { mode: "transaction" },
  );

  if (decision.deselectSiblingIds.length > 0) {
    const deselectSet = new Set(decision.deselectSiblingIds);
    await Promise.all(
      siblingMedia
        .filter((item) => deselectSet.has(item._id))
        .map((item) =>
          ctx.db.patch("mediaMetadata", item._id, {
            selectedForPublic: false,
            selectedForPublicAt: undefined,
            updatedAt: now,
          }),
        ),
    );
  }

  await ctx.db.patch("mediaMetadata", args.mediaId, {
    selectedForPublic: decision.selectedForPublic,
    selectedForPublicAt: now,
    status: decision.nextStatus,
    updatedAt: now,
  });
  return { mediaId: args.mediaId, updatedAt: now };
}

export async function archiveMediaHandler(
  ctx: MutationCtx,
  args: ObjectType<typeof projectMediaArgs>,
) {
  const now = Date.now();
  const media = await ctx.db.get("mediaMetadata", args.mediaId);

  const decision = await runBoundaryEffect(
    validateArchiveMedia({
      media: media ? toMediaSnapshot(media) : null,
      contentId: args.contentId,
    }),
    { mode: "transaction" },
  );

  await ctx.db.patch("mediaMetadata", args.mediaId, {
    selectedForPublic: decision.selectedForPublic,
    selectedForPublicAt: undefined,
    status: decision.nextStatus,
    updatedAt: now,
  });
  return { mediaId: args.mediaId, updatedAt: now };
}

export async function deleteMediaHandler(
  ctx: MutationCtx,
  args: ObjectType<typeof projectMediaArgs>,
) {
  const media = await ctx.db.get("mediaMetadata", args.mediaId);

  await runBoundaryEffect(
    validateDeleteMedia({
      media: media ? toMediaSnapshot(media) : null,
      contentId: args.contentId,
    }),
    { mode: "transaction" },
  );

  await ctx.db.delete("mediaMetadata", args.mediaId);
  return { mediaId: args.mediaId, deletedAt: Date.now() };
}
