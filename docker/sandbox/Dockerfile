# Ephemeral execution image for the Docker sandbox adapter.
# One container per assessment session: no capabilities, read-only rootfs, and a
# writable volume mounted on /workspace only.
FROM node:20-alpine

# Python and pytest ship in the image because most bank problems (dataset, mutation and
# practice submissions) are graded with pytest, and the sandbox has no network to
# install anything at run time.
RUN apk add --no-cache git openssh-client ca-certificates python3 py3-pip py3-pytest \
  && python3 -m pip install --break-system-packages fastapi==0.135.0 httpx==0.28.1 \
  && adduser -D -u 10001 candidate \
  && mkdir -p /workspace/exercise /workspace/practice \
  && chown -R candidate:candidate /workspace

ENV HOME=/home/candidate \
    PYTHONDONTWRITEBYTECODE=1 \
    GIT_TERMINAL_PROMPT=0 \
    NPM_CONFIG_UPDATE_NOTIFIER=false

USER candidate
WORKDIR /workspace/exercise

CMD ["sleep", "3600"]
