import crestLogo from './images/university_crest_logo_1797432323923.jpg';
import adminAvatar from './images/admin_profile_avatar_1797432324839.jpg';
import facultyAvatar from './images/faculty_profile_avatar_1797432325720.jpg';

export const ASSET_CREST_LOGO = crestLogo;
export const ASSET_ADMIN_AVATAR = adminAvatar;
export const ASSET_FACULTY_AVATAR = facultyAvatar;

export function resolveAssetUrl(url: string | undefined, role: 'admin' | 'faculty' = 'faculty'): string {
  if (!url) {
    return role === 'admin' ? adminAvatar : facultyAvatar;
  }
  if (url.includes('university_crest_logo')) return crestLogo;
  if (url.includes('admin_profile_avatar')) return adminAvatar;
  if (url.includes('faculty_profile_avatar')) return facultyAvatar;
  return url;
}
