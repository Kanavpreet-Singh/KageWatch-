import "server-only";
import { notFound } from "next/navigation";
import { ServiceError } from "./services/actor";

/** Turns a service's "not found" into the 404 page. */
export async function loadOr404<T>(promise: Promise<T>): Promise<T> {
  try {
    return await promise;
  } catch (error) {
    if (error instanceof ServiceError && error.code === "not_found") notFound();
    throw error;
  }
}
