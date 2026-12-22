import type {Instrumentation} from "next";
import {serviceFailure} from "./lib/service-failure";

// Use the route type alone. Dynamic route segments, headers and stack traces may contain private data.
export const onRequestError: Instrumentation.onRequestError = (error, _request, context) => {
  console.error(JSON.stringify({...serviceFailure("page", error), type: context.routeType}));
};
