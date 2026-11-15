export function publicationNotification(kind:"published"|"replaced"|"unpublished",seasonName:string){
  const subject=kind==="unpublished"?"Leaderboard update withdrawn":"The leaderboard has been updated";
  const body=kind==="unpublished"?`The latest ${seasonName} update has been taken down while it is checked.`:`There is a new ${seasonName} update.`;
  return {subject,textBody:`${body} Sign in to the private Health Leaderboard to see it.`};
}
