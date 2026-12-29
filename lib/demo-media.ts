// Demo photos are not uploaded to Blob. The file name holds the Pexels photo id and the image is served by Pexels.
export const DEMO_PHOTO = "de100000-0000-4000-8000-";

export const demoPhotoUrl = (name: string) => {
  if (!name.startsWith(DEMO_PHOTO)) return null;
  const id = Number(name.slice(DEMO_PHOTO.length, DEMO_PHOTO.length + 12));
  return `https://images.pexels.com/photos/${id}/pexels-photo-${id}.jpeg?auto=compress&cs=tinysrgb&h=350`;
};
