// Comment ownership comes only from the QDN resource publisher (summary.name, set from the
// signing account), never from payload fields such as authorName or authorAddress.
export const isCommentPublisher = (comment, profile) => Boolean(
  profile?.name && comment?.publisherName && comment.publisherName === profile.name,
);

// Strips the client-side publisherName before a comment is written back to QDN.
export const toStoredComment = (comment) => {
  const stored = { ...comment };
  delete stored.publisherName;
  return stored;
};
