import bcryptjs from "bcryptjs";
// passportjs configuration
import passport, { Profile } from "passport";
import {
  Strategy as GoogleStrategy,
  
  VerifyCallback,
} from "passport-google-oauth20";
import { envVars } from "./env";
import { User } from "../modules/user/user.model";
import { isActive, Role } from "../modules/user/user.interface";
import { Strategy as LocalStrateegy } from "passport-local";

const INVALID_CREDENTIALS = "Invalid email or password";
// compared against when there is no real hash, so failed logins always cost one bcrypt check
const DUMMY_HASH = bcryptjs.hashSync("no-account-placeholder", Number(envVars.BCRYPT_SALT_ROUNDS) || 10);

passport.use(
  new LocalStrateegy(
    {
      usernameField: "email",
      passwordField: "password",
    },
    async (email, password, done) => {
      try {
        const isUserExist = await User.findOne({ email: email.toLowerCase().trim() });

        // Unknown email, Google-only account (no password) and wrong password all get the same
        // answer, and bcrypt always runs, so neither the message nor the timing reveals which
        // emails have accounts. Google-only users can set a password via "Forgot password".
        const isPasswordMatched = await bcryptjs.compare(
          String(password ?? ""),
          isUserExist?.password || DUMMY_HASH
        );
        if (!isUserExist || !isUserExist.password || !isPasswordMatched) {
          return done(null, false, { message: INVALID_CREDENTIALS });
        }

        // from here on the caller has proved they know the password
        if (isUserExist.isDeleted) {
          return done(null, false, { message: "This account has been deleted" });
        }
        if (isUserExist.isActive === isActive.BLOCKED || isUserExist.isActive === isActive.INACTIVE) {
          return done(null, false, { message: `This account is ${isUserExist.isActive.toLowerCase()}. Please contact support.` });
        }
        // checked after the password so unverified status isn't leaked to strangers
        if (!isUserExist.isVerified) {
          return done(null, false, {
            message: "Please verify your email before logging in.",
            code: "EMAIL_NOT_VERIFIED",
          } as { message: string });
        }

        return done(null, isUserExist);
      } catch (error) {
        // console.error("Error in Local Strategy:", error);
        return done(error);
      }
    }
  )
);
passport.use(
  new GoogleStrategy(
    {
      clientID: envVars.GOOGLE_CLIENT_ID,
      clientSecret: envVars.GOOGLE_CLIENT_SECRET,
      callbackURL: envVars.GOOGLE_CALLBACK_URL,
    },
    async (
      accessToken: string,
      refreshToken: string,
      profile: Profile,
      done: VerifyCallback
    ) => {
      try {
        const email = profile.emails?.[0].value;
        if (!email) {
          return done(null, false, { message: "No email found" });
        }

        let user = await User.findOne({ email });
        if (!user) {
          user = await User.create({
            email,
            name: profile.displayName,
            picture: profile.photos?.[0].value,
            role: Role.USER,
            isVerified: true,
            auths: [
              {
                provider: "google",
                providerId: profile.id,
              },
            ],
          });
          // console.log("New user created:", user);
        }
        return done(null, user);
      } catch (error) {
        // console.error("Error in Google Strategy:", error);
        return done(error);
      }
    }
  )
);

// eslint-disable-next-line @typescript-eslint/no-explicit-any
passport.serializeUser((user: any, done: (err: any, id?: any) => void) => {
  done(null, user._id);
});

passport.deserializeUser(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  async (id: string, done: (err: any, user?: any) => void) => {
    try {
      const user = await User.findById(id);
      done(null, user);
    } catch (error) {
      // console.error("Error in deserializing user:", error);
      done(error);
    }
  }
);
