import { db } from "../database/db";
import { wireGuardProfile } from "./wireguard";

export async function localVpnProfile() {
  const profile = await db.vpnProfiles.get("wireguard");
  return profile ? wireGuardProfile(profile.config, profile.name) : null;
}

export async function importVpnProfile(config: string, name: string) {
  const profile = wireGuardProfile(config, name);
  await db.vpnProfiles.put({ id: "wireguard", config, name: profile.name });
  return profile;
}
