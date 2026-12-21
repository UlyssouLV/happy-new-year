import { requeteAdministrateur } from "@/lib/api";
import { poserPause } from "@/lib/pauses";

export const POST = requeteAdministrateur((corps, id) => poserPause(id, corps));
