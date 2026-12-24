use super::{Core, CoreError, ErrorKind, from_door};
use crate::connections::{Added, Connected, Shared, TakenOff, add_space, handle_of};

impl Core {
    pub fn connections(&self, space: &str) -> Result<Connected, CoreError> {
        if let Some(demo) = &self.demo {
            return demo.connections(space);
        }
        self.owner_reach(space)?.connections().map_err(from_door)
    }

    pub fn end_connection(&self, space: &str, id: i64) -> Result<(), CoreError> {
        if let Some(demo) = &self.demo {
            return demo.end_connection(space, id);
        }
        self.owner_reach(space)?
            .end_connection(id)
            .map(drop)
            .map_err(from_door)
    }

    pub fn shared_connections(&self) -> Result<Option<Shared>, CoreError> {
        if let Some(demo) = &self.demo {
            return Ok(Some(demo.shared_connections()));
        }
        let config = self.config();
        if crate::door::address_of(Some(&config)).is_none() || config.door.token.is_empty() {
            return Ok(None);
        }
        let (door, token) = self.at_door()?;
        self.door_said(crate::door::connections_at(&door, &token))
            .map(|shared| Some(shared.on_this_device(&config)))
    }

    pub fn end_shared_connection(&self, id: i64) -> Result<(), CoreError> {
        if let Some(demo) = &self.demo {
            return demo.end_shared_connection(id);
        }
        let (door, token) = self.at_door()?;
        self.door_said(crate::door::end_connection_at(&door, &token, id))
    }

    pub fn add_to_connection(&self, id: i64, space: &str) -> Result<Added, CoreError> {
        if let Some(demo) = &self.demo {
            return demo.add_to_connection(id, space);
        }
        let (door, token) = self.at_door()?;
        let client = self.owner_reach(space)?;
        let handle = handle_of(&self.config(), space);
        self.door_said(add_space(&door, &token, &client, &handle, id))
    }

    pub fn remove_from_connection(&self, id: i64, handle: &str) -> Result<TakenOff, CoreError> {
        if let Some(demo) = &self.demo {
            return demo.remove_from_connection(id, handle);
        }
        let (door, token) = self.at_door()?;
        self.door_said(crate::door::drop_connection_space_at(
            &door, &token, id, handle,
        ))
    }

    fn at_door(&self) -> Result<(String, String), CoreError> {
        if self.offline {
            return Err(CoreError::new(
                ErrorKind::Offline,
                "P99 was opened offline, so nothing can be sent",
            ));
        }
        let door = crate::door::id_of(&self.config()).map_err(from_door)?;
        Ok((door, self.door_token()?))
    }
}
