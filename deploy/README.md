# Workshop deployment handoff

**Use the organizer's build, registry, GitOps and routing instructions first.** These files are portable examples for a static browser game, not a provisioned or tested EKS deployment.

For the Plural workshop's `ekslab-prod` cluster, see the [Kustomize and parent registration instructions](plural/README.md).

## What is supplied

- `../Dockerfile`: serves only the four game assets, using an unprivileged NGINX image.
- `../nginx.conf`: port 8080, stdout/stderr logs, `/healthz`, temporary writes under `/tmp`.
- `deployment.yaml`: one pod, health probes, resource requests/limits, no API-token mount, read-only root filesystem and an ephemeral `/tmp` volume.
- `service.yaml`: internal ClusterIP service on port 80, targeting container port 8080.
- `kustomization.yaml`: groups the two manifests.

The base-image registry/tag is an example from the [official unprivileged NGINX project](https://github.com/nginx/docker-nginx-unprivileged). Resolve the host-approved image and digest during setup. A floating tag is convenient preparation, not a reproducibility claim.

## Values to obtain from the host

| Needed value | Why |
| --- | --- |
| Approved starter and source repository/branch | Avoid divergent setup |
| Registry and image naming/tag convention | Push the built artifact where the cluster can pull it |
| Cluster CPU architecture | Build a compatible image, especially from an ARM laptop |
| Assigned namespace / service naming | Keep work inside the provided sandbox |
| GitOps repository and watched path | Commit manifests to the actual delivery workflow |
| Ingress/Gateway/load balancer convention and hostname | Obtain the URL participants and judges can open |
| Build credentials and lifetime | Use the supplied mechanism without committing secrets |
| Pod policy/resource quota | Adjust this example to the cluster's policy |

`image: badge-escape:workshop` is intentionally a placeholder. Replace it with the built image reference through the host's normal workflow. This pack contains no namespace, ingress, cluster ID, credentials or assumed domain.

## Optional local container check

Only if Docker and an approved image are available:

```bash
docker build -t badge-escape:local .
docker run --rm -p 8080:8080 --read-only --tmpfs /tmp:rw,nosuid,nodev,size=16m badge-escape:local
```

Run from the project root. Open `http://127.0.0.1:8080` and check `/healthz`. This does not deploy to EKS or demonstrate GitOps.

## Delivery sequence

1. Get the provided starter's simplest page onto the public URL early.
2. Use the supplied CI/build process to build and push the game container for the cluster's architecture.
3. Put the image reference and manifests into the assigned GitOps source. Commit through the supplied workflow.
4. Observe the controller's sync and pod/service health with the workshop's tools.
5. Open the actual public URL in a clean browser context and play a full run. Check asset loading, input, restart and health response.
6. Record the exact commit, image and URL for the demo. Keep the last working deployment available.

Plain `kubectl apply` is not a substitute for demonstrating the advertised GitOps workflow. If the hosts authorize a direct diagnostic, follow their context and namespace instructions.

## Fast failure triage

| Symptom | First useful check |
| --- | --- |
| ImagePullBackOff | Correct pushed image/tag, registry permissions, node architecture |
| CrashLoopBackOff | Container logs, port/config, writable `/tmp`, pod policy |
| Probe failure | `/healthz`, target port 8080, startup logs |
| Healthy pod but unreachable URL | Service selectors/endpoints and host-provided ingress routing |
| Old version at URL | GitOps desired revision, image identity, browser refresh/cache |
| Page loads but game does not | `/game.js` and `/styles.css` status/MIME, console errors, path base |
| GitOps sync failure | Correct watched repository/path and manifest validation |

Escalate environment-specific blockers to a host after a short focused investigation. Preserve a local playable copy for rehearsal, while being clear that it does not prove public deployment.
