import { SignInLink } from './sign-in-link';

export function SignInRequired() {
  return (
    <div className="box">
      <div className="box-header-timeline" role="heading">
        Sign in required
      </div>
      <div className="box-body">
        <p>
          Please <SignInLink>sign in</SignInLink> to view this page.
        </p>
      </div>
    </div>
  );
}
