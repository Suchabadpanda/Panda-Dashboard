# Pinned to the official nginx image on purpose. The Supervisor passes its own
# BUILD_FROM (the HA base image, which has no web server), so don't use it here.
# alpine-slim: nginx and its entrypoint hooks only, without the extra modules (njs, xslt,
# geoip, image-filter) and curl that the plain alpine tag adds; none are used here.
FROM nginx:1.27-alpine-slim

COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY www/ /usr/share/nginx/html/
# Name the scripts and stylesheets with a fingerprint of what's in them (app.js?v=3f2a…), so a
# browser keeps them until an update changes them instead of re-checking all of them every time
RUN cd /usr/share/nginx/html \
 && v=$(find js css -type f | sort | xargs cat | md5sum | cut -c1-10) \
 && sed -i -E "s#(src|href)=\"((js|css)/[^\"?]+)\"#\1=\"\2?v=$v\"#g" index.html \
 && grep -q "js/app.js?v=$v" index.html
# Runs as root before nginx starts (nginx image entrypoint hook)
COPY rootfs-options.sh /docker-entrypoint.d/05-options.sh
RUN chmod +x /docker-entrypoint.d/05-options.sh

LABEL io.hass.type="addon" io.hass.name="Panda Dashboard"
