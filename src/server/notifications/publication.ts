export function publicationNotification(kind:"published"|"replaced"|"unpublished",seasonName:string){
  const action=kind==="unpublished"?"withdrawn for review":kind==="replaced"?"updated":"published";
  return {subject:`Season snapshot ${action}`,textBody:`A snapshot for ${seasonName} has been ${action}. Sign in to the private Health Leaderboard to review the current status. Sensitive details are available only after authentication.`};
}
