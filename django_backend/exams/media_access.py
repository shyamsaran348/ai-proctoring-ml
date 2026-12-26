"""Access-controlled serving of uploaded and captured files under MEDIA_ROOT.

These files are face photos, proctoring evidence frames and answer scripts, so they are
never served publicly:
  * faculty (staff) accounts may open any file;
  * a student may open only files in their own folders (`<area>/<username>/...`);
  * everyone else gets 404, so the response does not reveal whether a file exists.
"""
import posixpath

from django.conf import settings
from django.http import Http404
from django.views.static import serve

# Top-level media folders whose second path segment is the owning student's username.
STUDENT_OWNED_AREAS = {'sessions', 'essays', 'students'}


def _is_owner(user, parts):
    return len(parts) >= 3 and parts[0] in STUDENT_OWNED_AREAS and parts[1] == user.username


def protected_media(request, path):
    user = request.user
    if not user.is_authenticated:
        raise Http404
    # Normalise before the ownership check so `sessions/me/../other/x.jpg` cannot pass it.
    norm = posixpath.normpath(path).lstrip('/')
    if norm.startswith('..'):
        raise Http404
    if not user.is_staff and not _is_owner(user, norm.split('/')):
        raise Http404
    response = serve(request, norm, document_root=settings.MEDIA_ROOT)
    response['Cache-Control'] = 'private, no-store'
    response['X-Content-Type-Options'] = 'nosniff'
    return response
