import { exigerAmi } from "@/lib/amis";
import { lectureAdministrateur, requeteAdministrateur } from "@/lib/api";
import { lireVideos } from "@/lib/lettres";
import { ancrerVideo } from "@/lib/videos";

export const POST = requeteAdministrateur((corps, id) => ancrerVideo(id, corps));
/** Où en sont les envois et les conversions. */
export const GET = lectureAdministrateur((_, id) => Response.json({ videos: lireVideos(exigerAmi(id).id) }));
