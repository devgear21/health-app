import { NextResponse } from "next/server";
import { z } from "zod";
import { auth } from "@/server/auth/auth";
import { AccessError } from "@/server/auth/session-authorization";
import { loadParticipantPhoto, ProfilePhotoError } from "@/server/services/profile-photo";

export async function GET(request:Request,context:{params:Promise<{participantId:string}>}){const session=await auth.api.getSession({headers:request.headers});if(!session)return NextResponse.json({error:"unauthenticated"},{status:401});const {participantId}=await context.params;if(!z.string().uuid().safeParse(participantId).success)return NextResponse.json({error:"not_found"},{status:404});try{const photo=await loadParticipantPhoto(session.user.id,participantId);return new Response(photo.bytes.buffer.slice(photo.bytes.byteOffset,photo.bytes.byteOffset+photo.bytes.byteLength) as ArrayBuffer,{headers:{"content-type":photo.mediaType,"content-length":String(photo.bytes.byteLength),"cache-control":"private, no-store","x-content-type-options":"nosniff","content-disposition":"inline"}});}catch(error){if(error instanceof AccessError)return NextResponse.json({error:"forbidden"},{status:403});if(error instanceof ProfilePhotoError)return NextResponse.json({error:"not_found"},{status:404});throw error;}}
