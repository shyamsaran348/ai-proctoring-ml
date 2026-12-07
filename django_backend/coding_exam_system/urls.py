"""
URL configuration for coding_exam_system project.
"""
from django.contrib import admin
from django.urls import path, include, re_path
from django.conf import settings
from django.conf.urls.static import static
from django.http import HttpResponse, JsonResponse
from django.views.generic import TemplateView
from django.views.static import serve
import os


urlpatterns = [
    path('admin/', admin.site.urls),
    path('api/', include('exams.urls')),
    # Add favicon route to prevent 404 errors
    path('favicon.ico', lambda request: HttpResponse(status=204, content_type='image/x-icon')),
    # MongoDB test endpoint
    path('test-mongo/', lambda request: JsonResponse({'status': 'MongoDB test endpoint'}), name='test_mongo'),
    # URL debug endpoint
    path('debug-urls/', lambda request: JsonResponse({
        'available_urls': [
            '/api/problems/',
            '/api/sessions/',
            '/api/sessions/{id}/submit/',
            '/api/execute/'
        ]
    }), name='debug_urls'),
    
    # Route for serving built static assets from React's dist/assets
    path('assets/<path:path>', serve, {
        'document_root': os.path.join(settings.BASE_DIR.parent, 'react_frontend', 'dist', 'assets')
    }),
    
]

# Serve static and media files in development
if settings.DEBUG:
    urlpatterns += static(settings.STATIC_URL, document_root=settings.STATIC_ROOT)
    urlpatterns += static(settings.MEDIA_URL, document_root=settings.MEDIA_ROOT)

# The SPA catch-all must come last: Django matches patterns in order, so anything
# appended after it (such as the media route above) would never be reached.
urlpatterns += [
    re_path(r'^.*$', TemplateView.as_view(template_name='index.html'), name='react_index'),
]
