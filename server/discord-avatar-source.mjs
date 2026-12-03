export function linkedDiscordAvatar(state,user) {
    const identity=(user.identities||[]).find(item=>item.provider==='discord');if(!identity?.subject)return null;
    const row=(state.discordAuthorizations||[]).find(item=>item.discordUserId===identity.subject&&(!item.smokeUserId||item.smokeUserId===user.id));
    const candidates=(row?.lastSyncedAt||row?.lastAuthorizedAt||0)>(identity.avatarUpdatedAt||0)?[row?.avatarUrl,identity.avatarUrl]:[identity.avatarUrl,row?.avatarUrl];
    return candidates.find(value=>{try{const url=new URL(value);return url.protocol==='https:'&&url.hostname==='cdn.discordapp.com'&&(url.pathname.startsWith('/avatars/'+identity.subject+'/')||/^\/embed\/avatars\/[0-5]\.png$/.test(url.pathname));}catch{return false;}})||null;
  }
