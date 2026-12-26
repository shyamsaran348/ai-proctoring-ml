"""
URL configuration for coding_exam_system project.
"""
from django.contrib import admin
from django.urls import path, include, re_path
from django.conf import settings
from django.conf.urls.static import static
from django.http import HttpResponse
from django.views.generic import TemplateView
from django.views.static import serve
from exams.media_access import protected_media
import os


urlpatterns = [
    path('admin/', admin.site.urls),
    path('api/', include('exams.urls')),
    # Add favicon route to prevent 404 errors
    path('favicon.ico', lambda request: HttpResponse(status=204, content_type='image/x-icon')),
    
    # Route for serving built static assets from React's dist/assets
    path('assets/<path:path>', serve, {
        'document_root': os.path.join(settings.BASE_DIR.parent, 'react_frontend', 'dist', 'assets')
    }),

    # Face photos, evidence frames and answer scripts: login and ownership checked, in every mode.
    path('media/<path:path>', protected_media, name='protected_media'),
    
]

# Serve static files in development. Media is never served this way: see protected_media.
if settings.DEBUG:
    urlpatterns += static(settings.STATIC_URL, document_root=settings.STATIC_ROOT)

# The SPA catch-all must come last: Django matches patterns in order, so anything
# appended after it would never be reached.
urlpatterns += [
    re_path(r'^.*$', TemplateView.as_view(template_name='index.html'), name='react_index'),
]
