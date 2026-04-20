import type { ApiClient } from "../../../api/client";
import type {
  ContactGetUserRequest,
  ContactGetUserResponse,
  ContactListUsersRequest,
  ContactListUsersResponse,
} from "./types";

export interface UserApi {
  listUsers(params: ContactListUsersRequest): Promise<ContactListUsersResponse>;
  getUser(params: ContactGetUserRequest): Promise<ContactGetUserResponse>;
}

export function createUserApi(client: ApiClient): UserApi {
  return {
    listUsers: (params) =>
      client.get<ContactListUsersResponse>("user/list", {
        department_id: params.department_id,
      }),
    getUser: (params) =>
      client.get<ContactGetUserResponse>("user/get", { userid: params.userid }),
  };
}
