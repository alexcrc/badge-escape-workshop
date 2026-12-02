# Deploy Badge Escape with Plural

1. Build the repository's Dockerfile with the workshop pipeline. Publish the image to the assigned registry and record its full tag or digest.
2. In Plural, create a Git-sourced service on the assigned cluster and namespace. Use branch `main`, folder `deploy/chart`, and Helm release name `badge-escape`.
3. Set `image.ref` in the service's Helm values to the published image. If the workshop provides an image pull Secret, reference it under `image.pullSecrets` with a list of objects containing `name`.
4. Connect the workshop-provided route to the `badge-escape` Service on port 80. NGINX listens on port 8080 and answers readiness and liveness probes at `/healthz`.
5. Verify the Git revision in Plural, then load the demo URL in a fresh browser and play a keyboard round.

Validate the chart with a published image reference.

```sh
helm lint deploy/chart --set-string image.ref="$IMAGE_REF"
helm template badge-escape deploy/chart --set-string image.ref="$IMAGE_REF"
```

To roll back, restore the last working image reference and chart revision through the workshop GitOps workflow.

[Plural Git-hosted Helm charts](https://docs.plural.sh/plural-features/continuous-deployment/helm-service#helm-repositories-stored-in-git)
