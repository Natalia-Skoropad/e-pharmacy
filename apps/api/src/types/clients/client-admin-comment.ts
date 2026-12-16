export type ClientAdminCommentDto = Readonly<{
  id: string;
  clientId: string;
  text: string;
  createdAt: string;

  author: Readonly<{
    userId: string;
    displayName: string;
    pictureUrl?: string;
  }>;
}>;
