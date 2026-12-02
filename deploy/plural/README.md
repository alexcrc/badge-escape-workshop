# Badge Escape workshop deployment

The workshop parent GitOps repository sources the self-contained `k8s/` directory from `main`. The target cluster is `ekslab-prod` and the workload namespace is `badge-escape`.

1. Build the app's Dockerfile and publish it through the workshop's approved build and registry workflow.
2. Set `IMAGE_REF` to the full published image tag or digest, then run the following from the app repository root.

   ```sh
   (cd k8s && kustomize edit set image "badge-escape=$IMAGE_REF")
   kustomize build k8s
   ```

3. Verify the rendered Deployment uses that image. Commit and push the updated `k8s/kustomization.yaml` to `main`.
4. Add [badge-escape.yaml](badge-escape.yaml) to the workshop parent repository at `bootstrap/apps/badge-escape.yaml` through the organizer's GitOps workflow.
5. Once the Deployment is ready, verify the route to `badge-escape.lab.pocs.plural.sh`, request `/healthz`, and start a keyboard round in a fresh browser.

The Ingress uses the workshop's reported `nginx`-compatible class and sends requests to Service port 80. Check the lab's routing and TLS setup before sharing the URL.
