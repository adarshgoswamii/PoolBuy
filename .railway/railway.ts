import { defineRailway, github, project, service } from "railway/iac";

export default defineRailway(() => {
  const storefront = service("poolbuy-opencart", {
    source: github("adarshgoswamii/PoolBuy"),
    build: {
      builder: "DOCKERFILE",
      dockerfilePath: "deploy/Dockerfile",
    },
    healthcheck: "/healthz",
    healthcheckTimeout: 180,
  });

  return project("PoolBuy", { resources: [storefront] });
});
