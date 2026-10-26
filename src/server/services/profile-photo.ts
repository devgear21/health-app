import "server-only";

import { createHash, randomUUID } from "node:crypto";

import { and, eq, max } from "drizzle-orm";

import { AccessError } from "@/server/auth/session-authorization";
import { db } from "@/server/db";
import { auditEvents, memberships, participants } from "@/server/db/schema";
import { readPrivateFile, removePrivateFile, writePrivateFile } from "@/server/storage/private-files";

const PHOTO_MAX_BYTES=2*1024*1024;
const allowedTypes=new Set(["image/jpeg","image/png"]);

export class ProfilePhotoError extends Error{constructor(readonly code:"profile_not_found"|"inactive_membership"|"invalid_file"|"file_too_large"|"not_found"){super(code);this.name="ProfilePhotoError";}}

function validSignature(type:string,bytes:Uint8Array):boolean{
  if(type==="image/jpeg")return bytes[0]===0xff&&bytes[1]===0xd8&&bytes.at(-2)===0xff&&bytes.at(-1)===0xd9;
  if(type==="image/png")return Buffer.from(bytes.subarray(0,8)).equals(Buffer.from([137,80,78,71,13,10,26,10]));
  return false;
}

export async function storeOwnProfilePhoto(actorId:string,input:{file:File;correlationId:string},now=new Date()){
  if(!allowedTypes.has(input.file.type)||input.file.size<=0)throw new ProfilePhotoError("invalid_file");
  if(input.file.size>PHOTO_MAX_BYTES)throw new ProfilePhotoError("file_too_large");
  const bytes=new Uint8Array(await input.file.arrayBuffer());if(bytes.byteLength!==input.file.size||!validSignature(input.file.type,bytes))throw new ProfilePhotoError("invalid_file");
  const storageKey=`${randomUUID()}/${randomUUID()}`;const sha256=createHash("sha256").update(bytes).digest("hex");await writePrivateFile(storageKey,bytes);
  let priorStorageKey:string|null=null;
  try{const result=await db.transaction(async tx=>{const [profile]=await tx.select({id:participants.id,groupId:participants.groupId,status:memberships.status,photoStorageKey:participants.photoStorageKey}).from(participants).innerJoin(memberships,and(eq(memberships.groupId,participants.groupId),eq(memberships.userId,participants.userId))).where(eq(participants.userId,actorId)).for("update").limit(1);if(!profile)throw new ProfilePhotoError("profile_not_found");if(profile.status!=="active")throw new ProfilePhotoError("inactive_membership");priorStorageKey=profile.photoStorageKey;await tx.update(participants).set({photoStorageKey:storageKey,photoMediaType:input.file.type,photoByteSize:bytes.byteLength,photoSha256:sha256,photoUpdatedAt:now}).where(eq(participants.id,profile.id));const [revision]=await tx.select({value:max(auditEvents.revision)}).from(auditEvents).where(and(eq(auditEvents.entityType,"participant"),eq(auditEvents.entityId,profile.id)));await tx.insert(auditEvents).values({actorId,action:profile.photoStorageKey?"participant.photo_replaced":"participant.photo_added",entityType:"participant",entityId:profile.id,revision:Number(revision?.value??0)+1,reason:"participant_self_service",correlationId:input.correlationId,metadata:{groupId:profile.groupId,mediaType:input.file.type,byteSize:bytes.byteLength,sha256}});return {participantId:profile.id,mediaType:input.file.type,byteSize:bytes.byteLength,updatedAt:now};});if(priorStorageKey)await removePrivateFile(priorStorageKey).catch(()=>undefined);return result;}catch(error){await removePrivateFile(storageKey).catch(()=>undefined);throw error;}
}

export async function removeOwnProfilePhoto(actorId:string,correlationId:string,now=new Date()){
  let storageKey:string|null=null;const result=await db.transaction(async tx=>{const [profile]=await tx.select({id:participants.id,groupId:participants.groupId,status:memberships.status,photoStorageKey:participants.photoStorageKey}).from(participants).innerJoin(memberships,and(eq(memberships.groupId,participants.groupId),eq(memberships.userId,participants.userId))).where(eq(participants.userId,actorId)).for("update").limit(1);if(!profile)throw new ProfilePhotoError("profile_not_found");if(profile.status!=="active")throw new ProfilePhotoError("inactive_membership");if(!profile.photoStorageKey)throw new ProfilePhotoError("not_found");storageKey=profile.photoStorageKey;await tx.update(participants).set({photoStorageKey:null,photoMediaType:null,photoByteSize:null,photoSha256:null,photoUpdatedAt:now}).where(eq(participants.id,profile.id));const [revision]=await tx.select({value:max(auditEvents.revision)}).from(auditEvents).where(and(eq(auditEvents.entityType,"participant"),eq(auditEvents.entityId,profile.id)));await tx.insert(auditEvents).values({actorId,action:"participant.photo_removed",entityType:"participant",entityId:profile.id,revision:Number(revision?.value??0)+1,reason:"participant_self_service",correlationId,metadata:{groupId:profile.groupId}});return {participantId:profile.id,removedAt:now};});if(storageKey)await removePrivateFile(storageKey).catch(()=>undefined);return result;
}

export async function loadParticipantPhoto(actorId:string,participantId:string){
  const [photo]=await db.select({groupId:participants.groupId,storageKey:participants.photoStorageKey,mediaType:participants.photoMediaType,byteSize:participants.photoByteSize,sha256:participants.photoSha256}).from(participants).where(and(eq(participants.id,participantId),eq(participants.participationStatus,"active"))).limit(1);if(!photo?.storageKey||!photo.mediaType||!photo.byteSize||!photo.sha256)throw new ProfilePhotoError("not_found");
  const [membership]=await db.select({status:memberships.status}).from(memberships).where(and(eq(memberships.groupId,photo.groupId),eq(memberships.userId,actorId))).limit(1);if(membership?.status!=="active")throw new AccessError("forbidden");
  const bytes=await readPrivateFile(photo.storageKey).catch(()=>{throw new ProfilePhotoError("not_found");});if(bytes.byteLength!==photo.byteSize||createHash("sha256").update(bytes).digest("hex")!==photo.sha256)throw new ProfilePhotoError("not_found");return {bytes,mediaType:photo.mediaType};
}
