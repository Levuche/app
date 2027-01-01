# The container that looks at files in lessons (docs/COURSES.md, "Files"):
# ClamAV, from its makers' own image, behind a small web server on port 8080
# (server.py). Built and run by Cloudflare Containers from
# courses-checker/wrangler.jsonc.
#
# It has no internet when it runs, so the lists of known malware are put in
# when the image is built: build it again every week (the "Course file
# checker" workflow). LISTS_FROM changes with each build, or an old layer
# with old lists would be used again.
FROM python:3.13-alpine AS python

FROM clamav/clamav:1.4
# The server needs nothing beyond Python's own library.
COPY --from=python /usr/local /usr/local
ARG LISTS_FROM=unknown
RUN echo "lists from ${LISTS_FROM}" && freshclam --stdout --no-warnings
WORKDIR /app
COPY clamd.conf server.py ./
RUN install -d -o clamav -g clamav /work
USER clamav
EXPOSE 8080
# In place of the image's own start, which looks for new lists each day.
ENTRYPOINT ["python3", "server.py"]
